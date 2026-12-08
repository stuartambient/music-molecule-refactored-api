export function runUpdateWorker(createWorker, workerData, target, kind, errorKind, progress = {}) {
  const progressId = progress.onStart?.(kind);
  let finished = false;
  const finish = (error, result) => {
    if (finished) return;
    finished = true;
    progress.onFinish?.(progressId);
    if (!error) {
      try { progress.onChange?.(result); }
      catch (failure) { console.error('Could not refresh editor rows:', failure); }
    }
    if (!target || target.isDestroyed()) return;
    if (error)
      target.send('update-error', errorKind, {
        result: error.message || String(error),
        ...(result ? { report: result } : {})
      });
    else target.send('update-complete', kind, result);
  };
  try {
    const worker = createWorker({ workerData });
    worker.on('message', (message) => {
      if (finished) return;
      if (message?.progress) {
        progress.onProgress?.(progressId, message.progress);
        return;
      }
      if (message && Object.hasOwn(message, 'error'))
        finish(new Error(message.error || 'The update worker reported an error.'), message.report);
      else if (message?.result && typeof message.result === 'object') finish(null, message.result);
      else
        finish(
          new Error(
            typeof message?.result === 'string'
              ? message.result
              : 'The update worker returned an invalid result.'
          )
        );
    });
    worker.on('error', (error) => finish(error));
    worker.on('exit', (code) =>
      finish(new Error(`The update worker stopped without a result (exit ${code}).`))
    );
    worker.postMessage('');
  } catch (error) {
    finish(error);
  }
}
