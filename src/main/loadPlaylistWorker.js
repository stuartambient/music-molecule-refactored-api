import { assertSupportedSchema } from './catalogMigrations.js';
import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { loadCatalogPlaylist, loadLikedTracks } from './playlistCatalog.js';

if (!parentPort) throw Error('IllegalState');
parentPort.once('message', async () => {
  let db;
  try {
    db = new Database(workerData.dbPath, { readonly: true, fileMustExist: true });
    assertSupportedSchema(db);
    const onProgress = workerData.progress
      ? (progress) => parentPort.postMessage({ progress })
      : undefined;
    const result =
      workerData.kind === 'liked'
        ? await loadLikedTracks(db, onProgress)
        : await loadCatalogPlaylist(db, workerData.data[0], onProgress);
    parentPort.postMessage({
      data: workerData.progress ? { ...result, tracks: [], streamed: true } : result
    });
  } catch (error) {
    parentPort.postMessage({ error: error.message });
  } finally {
    db?.close();
    parentPort.close();
  }
});
