import { parentPort, workerData } from 'node:worker_threads';
import { openCatalogDatabase } from './catalogDatabase.js';
import { checkCatalog, catalogStartupFailure } from './catalogChecks.js';

if (!parentPort) throw new Error('Catalog startup must run in a worker.');
let db;
let status;
try {
  db = openCatalogDatabase(workerData.dbPath);
  status = checkCatalog(db, { backupDirectory: workerData.backupDirectory });
} catch (error) {
  status = catalogStartupFailure(error);
} finally {
  db?.close();
}
parentPort.postMessage(status);
parentPort.close();
