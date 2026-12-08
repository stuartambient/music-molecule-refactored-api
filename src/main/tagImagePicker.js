import path from 'node:path';

// Share one pending native dialog per editor, including duplicate IPC requests.
export function createTagImagePicker({ dialog, windowForSender, grantArtworkAccess }) {
  const pending = new WeakMap();
  return (sender, files, delayed = false) => {
    if (pending.has(sender)) return pending.get(sender);
    const request = Promise.resolve().then(async () => {
      const window = windowForSender(sender);
      if (!window || window.isDestroyed() || sender.isDestroyed()) return;
      const folder = path.dirname(Array.isArray(files) ? files[0] : files);
      const result = await dialog.showOpenDialog(window, {
        defaultPath: path.normalize(folder),
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }]
      });
      if (window.isDestroyed() || sender.isDestroyed()) return;
      if (result.canceled || !result.filePaths.length) {
        sender.send('updated-tags', 'update-cancelled');
        return;
      }
      const image = result.filePaths[0].replaceAll('\\', '/');
      grantArtworkAccess(sender, image);
      if (delayed) sender.send('save-image-folder', image);
    }).finally(() => pending.delete(sender));
    pending.set(sender, request);
    return request;
  };
}
