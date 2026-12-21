import { catalogStartupFailure } from './catalogStartupFailure.js';

function checkInWorker(createWorker, workerData) {
  return new Promise((resolve) => {
    let worker;
    let status;
    let failure;
    try {
      worker = createWorker({ workerData });
      worker.on('message', (value) => {
        if (status || failure) {
          failure = new Error('The catalog startup worker returned more than one result.');
          return;
        }
        if (
          !value ||
          typeof value.ok !== 'boolean' ||
          (!value.ok && typeof value.error !== 'string')
        )
          failure = new Error('The catalog startup worker returned an invalid result.');
        else status = value;
      });
      worker.on('error', (error) => {
        failure = error;
      });
      worker.once('exit', (code) => {
        if (failure || code !== 0 || !status)
          resolve(
            catalogStartupFailure(
              failure ||
                new Error(
                  'The catalog startup worker stopped before completing (exit ' + code + ').'
                )
            )
          );
        else resolve(status);
      });
    } catch (error) {
      // Construction is the only operation before listeners; no live worker owns the catalog here.
      resolve(catalogStartupFailure(error));
    }
  });
}

export function createCatalogStartup({
  createWorker,
  workerData,
  closeDatabase,
  openDatabase,
  registerSearch
}) {
  let pending;
  return function initialize() {
    if (pending) return pending;
    pending = Promise.resolve()
      .then(async () => {
        try {
          closeDatabase();
          const status = await checkInWorker(createWorker, workerData);
          if (!status.ok) return status;
          // The worker has exited and closed its handle. Register connection-local search on the app handle.
          registerSearch(openDatabase());
          return status;
        } catch (error) {
          closeDatabase();
          return catalogStartupFailure(error);
        }
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}
