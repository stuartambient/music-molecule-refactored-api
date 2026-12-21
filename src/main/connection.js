import path from 'node:path';
import { paths } from './paths.js';
import { openCatalogDatabase } from './catalogDatabase.js';

export const dbPath =
  paths.testProfile || import.meta.env.PROD
    ? paths.db
    : path.resolve(process.cwd(), import.meta.env.MAIN_VITE_DB_PATH_DEV || 'src/db/music.db');

export const backupDirectory =
  paths.testProfile || import.meta.env.PROD
    ? paths.backups
    : path.resolve(process.cwd(), import.meta.env.MAIN_VITE_DB_BACKUP_DEV || 'src/db', 'backups');

let db = null;

export function openDatabase() {
  if (db?.open) return db;

  db = openCatalogDatabase(dbPath);
  return db;
}

export function getDB() {
  if (!db?.open) throw new Error('The music database is not open.');
  return db;
}

export function closeDB() {
  if (db?.open) db.close();
  db = null;
}

process.on('exit', () => {
  try {
    if (db?.open) db.pragma('optimize');
  } catch (error) {
    console.error('Database optimization failed:', error);
  } finally {
    closeDB();
  }
});

// Keep existing query modules connected to the current handle after recovery.
export { db as default };
