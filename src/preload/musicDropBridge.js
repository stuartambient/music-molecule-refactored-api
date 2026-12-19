// File objects must be resolved in preload before crossing IPC.
export function createMusicDropBridge(ipcRenderer, webUtils) {
  return (files) => {
    if (!Array.isArray(files) || !files.length || files.length > 10000)
      return Promise.reject(new Error('Drop between 1 and 10,000 files or folders at a time.'));
    try {
      const paths = files.map((file) => webUtils.getPathForFile(file));
      if (paths.some((file) => !file))
        throw new Error('Drop files directly from your file manager.');
      return ipcRenderer.invoke('prepare-dropped-files', paths);
    } catch (error) {
      return Promise.reject(error);
    }
  };
}
