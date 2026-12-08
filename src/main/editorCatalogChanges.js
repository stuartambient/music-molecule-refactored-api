// Read committed catalog rows only for changed paths, without reloading an editor selection.
export function createEditorCatalogChanges({ getEditor, getCatalog, platform }) {
  return (paths, exclude) => {
    const editor = getEditor();
    if (!editor || editor.isDestroyed() || editor.webContents === exclude || !paths?.length) return;
    try {
      const lookup = getCatalog().prepare(
        `SELECT * FROM "audio-tracks" WHERE audiotrack COLLATE ${platform === 'win32' ? 'NOCASE' : 'BINARY'} = ?`
      );
      const rows = [], removedPaths = [];
      for (const file of new Set(paths)) {
        const found = lookup.all(file);
        if (found.length) rows.push(...found);
        else removedPaths.push(file);
      }
      editor.webContents.send('catalog-rows-changed', { rows, removedPaths, platform });
    } catch (error) {
      console.error('Could not synchronize tag editor rows:', error);
    }
  };
}
