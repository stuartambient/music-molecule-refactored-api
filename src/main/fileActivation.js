import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fileTypes from '../shared/explorerFileTypes.cjs';

const supported = new Set(fileTypes.extensions.map((extension) => '.' + extension));
export function launchFiles(argv, cwd, packaged, platform = process.platform) {
  const flavor = platform === 'win32' ? path.win32 : path.posix;
  return argv
    .slice(packaged ? 1 : 2)
    .filter(
      (value) =>
        typeof value === 'string' &&
        !value.startsWith('-') &&
        !value.includes('\0') &&
        !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
        supported.has(flavor.extname(value).toLowerCase())
    )
    .slice(0, 10000)
    .map((value) => flavor.resolve(cwd, value));
}

// OS-supplied paths stay in the main process. Renderers can claim only issued IDs.
export function createFileActivationInbox({
  delay = 120,
  schedule = setTimeout,
  cancel = clearTimeout
} = {}) {
  let batches = [],
    timer,
    notify,
    restore = () => {};
  const requests = new Map();
  function flush() {
    timer = undefined;
    if (!notify || !batches.length) return;
    const pending = batches;
    batches = [];
    for (const batch of pending) {
      const id = randomUUID();
      requests.set(id, batch);
      notify({ id, count: batch.files.length, mode: batch.mode });
    }
  }
  function take(id) {
    const request = requests.get(id);
    if (!request) throw new Error('This Explorer request is no longer available.');
    requests.delete(id);
    return request;
  }
  return {
    enqueue(paths, requestedMode = 'play') {
      const mode = requestedMode === 'append' ? 'append' : 'play';
      if (paths.length) {
        let batch = batches.at(-1);
        if (!batch || batch.mode !== mode) {
          batch = { files: [], mode };
          batches.push(batch);
        }
        batch.files.push(...paths.slice(0, Math.max(0, 10000 - batch.files.length)));
        if (timer) cancel(timer);
        timer = schedule(flush, delay);
      }
      restore();
    },
    connect(send, show) {
      notify = send;
      restore = show;
      if (batches.length) flush();
    },
    disconnect() {
      notify = undefined;
      batches = [...requests.values(), ...batches];
      requests.clear();
    },
    take(id) {
      return take(id).files;
    },
    takeRequest: take,
    close() {
      if (timer) cancel(timer);
      batches = [];
      requests.clear();
      notify = undefined;
    }
  };
}
export const fileActivationInbox = createFileActivationInbox();

export function registerFileActivation(
  app,
  inbox,
  { argv = process.argv, cwd = process.cwd(), platform = process.platform } = {}
) {
  const files = launchFiles(argv, cwd, app.isPackaged, platform);
  const mode = argv.includes('--mm-explorer-append') ? 'append' : 'play';
  const primary = app.requestSingleInstanceLock({ files, mode });
  if (!primary) return false;
  inbox.enqueue(files, mode);
  app.on('second-instance', (_event, args, directory, data) => {
    const incoming = Array.isArray(data?.files)
      ? data.files
      : launchFiles(args, directory, app.isPackaged, platform);
    const mode =
      data?.mode === 'append' || (!data && args.includes('--mm-explorer-append'))
        ? 'append'
        : 'play';
    inbox.enqueue(launchFiles(['app', ...incoming], directory, true, platform), mode);
  });
  app.on('open-file', (event, file) => {
    event.preventDefault();
    inbox.enqueue(launchFiles(['app', file], cwd, true, platform));
  });
  app.once('will-quit', () => inbox.close());
  return true;
}
