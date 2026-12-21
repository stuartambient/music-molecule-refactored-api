// Manual and scheduled requests share the complete folders-then-files update.
export function createCatalogUpdate(runScan) {
  let active = null;
  return function updateCatalog(target) {
    if (active) {
      if (target) active.targets.add(target);
      return active.promise;
    }
    const job = { targets: new Set(target ? [target] : []) };
    const receiver = {
      isDestroyed: () => false,
      send(...args) {
        for (const target of job.targets) {
          if (target.isDestroyed()) continue;
          try {
            target.send(...args);
          } catch (error) {
            console.error('Could not deliver catalog update result:', error);
          }
        }
      }
    };
    active = job;
    // Defer execution until the shared promise is assigned, including synchronous failures.
    job.promise = Promise.resolve()
      .then(async () => {
        const results = {};
        const failures = [];
        const summary = {};
        for (const kind of ['folders', 'files']) {
          try {
            // Progress is published by the scan hub; reserve result notifications for the final summary.
            results[kind] = await runScan(kind);
            const count = (value) => (Array.isArray(value) ? value.length : value || 0);
            summary[kind] = {
              added: count(results[kind].new),
              removed: count(results[kind].deleted),
              skippedRoots: results[kind].skippedRoots || []
            };
          } catch (error) {
            failures.push(error);
            summary[kind] = { error: error.message || String(error) };
          }
        }
        receiver.send(
          failures.length ? 'update-error' : 'update-complete',
          failures.length ? 'catalog-error' : 'catalog',
          summary
        );
        if (failures.length)
          throw new AggregateError(failures, 'Catalog update completed with scan errors.');
        return results;
      })
      .finally(() => {
        active = null;
      });
    return job.promise;
  };
}
