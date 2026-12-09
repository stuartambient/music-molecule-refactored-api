const pathKey = (value, platform) => {
  const path = platform === 'win32' ? value.replaceAll('\\', '/').toLowerCase() : value;
  return path.replace(/\/+$/, '');
};

export function matchesEditorSelection(row, selection, platform) {
  if (!selection) return false;
  const values = Array.isArray(selection.value) ? selection.value : [selection.value];
  switch (selection.listType) {
    case 'artist-tracks': return values.includes(row.performers);
    case 'genre-tracks':
      return selection.value === 'No Genres Specified'
        ? row.genres == null || ['', ' '].includes(row.genres)
        : values.includes(row.genres);
    case 'album-tracks':
    case 'root-tracks': {
      const file = pathKey(row.audiotrack, platform);
      return values.some((folder) => file.startsWith(pathKey(folder, platform) + '/'));
    }
    default: return false;
  }
}

// Keep existing rows in place; insert scan additions using the grid's current sort.
export function createEditorRowOrder() {
  let positions;
  return {
    reset() { positions = undefined; },
    capture(api) {
      if (!positions) {
        positions = new Map();
        api.forEachNodeAfterFilterAndSort((node) => positions.set(node.id, positions.size));
        api.forEachNode((node) => {
          if (!positions.has(node.id)) positions.set(node.id, positions.size);
        });
      }
    },
    forget(rows) {
      for (const row of rows) positions?.delete(row.track_id);
    },
    apply({ nodes }) {
      if (!positions) return;
      // AG Grid supplies nodes in the active (including multi-column) sort order.
      // Attach each run of additions to its next existing neighbour, then merge
      // without reordering existing rows whose edits intentionally stayed put.
      const before = new Map();
      let additions = [];
      for (const node of nodes) {
        if (!positions.has(node.id)) additions.push(node.id);
        else if (additions.length) {
          before.set(node.id, additions);
          additions = [];
        }
      }
      if (before.size || additions.length) {
        const existing = [...positions.keys()].sort((a, b) => positions.get(a) - positions.get(b));
        const merged = existing.flatMap((id) => [...(before.get(id) || []), id]);
        merged.push(...additions);
        positions = new Map(merged.map((id, index) => [id, index]));
      }
      nodes.sort((a, b) => positions.get(a.id) - positions.get(b.id));
    }
  };
}

export function rebaseEditorUndos(undos, rows) {
  const incoming = new Map(rows.map((row) => [row.track_id, row]));
  const seen = new Set();
  let changed = false;
  const rebased = undos.map((edit) => {
    const key = JSON.stringify([edit.rowId, edit.field]);
    if (seen.has(key)) return edit;
    seen.add(key);
    const row = incoming.get(edit.rowId);
    if (!row || Object.is(edit.oldValue, row[edit.field])) return edit;
    changed = true;
    return { ...edit, oldValue: row[edit.field] };
  });
  return changed ? rebased : undos;
}

// A newer scan/save supersedes a deferred snapshot for the same file.
export function combineEditorCatalogChanges(changes) {
  const rows = new Map(), removed = new Map();
  const platform = changes.at(-1)?.platform;
  for (const change of changes) {
    for (const row of change.rows) {
      rows.set(row.track_id, row);
      removed.delete(pathKey(row.audiotrack, platform));
    }
    for (const file of change.removedPaths) {
      const key = pathKey(file, platform);
      removed.set(key, file);
      for (const [id, row] of rows)
        if (pathKey(row.audiotrack, platform) === key) rows.delete(id);
    }
  }
  return { rows: [...rows.values()], removedPaths: [...removed.values()], platform };
}

export function catalogRemovesTrack(file, change) {
  return typeof file === 'string' && change.removedPaths.some((removed) =>
    pathKey(removed, change.platform) === pathKey(file, change.platform));
}

export function discardRemovedTrackEdits(edits, change) {
  const retained = edits.filter((edit) => !catalogRemovesTrack(edit.audiotrack, change));
  return retained.length === edits.length ? edits : retained;
}

export function editorCatalogTransaction(current, changes, undos, selection) {
  const { rows, removedPaths, platform } = changes;
  const existing = new Map(current.map((row) => [row.track_id, row]));
  const pending = new Map();
  for (const edit of undos) {
    if (!pending.has(edit.rowId)) pending.set(edit.rowId, {});
    pending.get(edit.rowId)[edit.field] = edit.newValue;
  }
  const removed = new Set(removedPaths.map((file) => pathKey(file, platform)));
  const transaction = { update: [], add: [], remove: [] };
  const deferred = { rows: [], removedPaths: [], platform };
  const incoming = new Map(rows.map((row) => [row.track_id, row]));
  for (const row of current) {
    if (!removed.has(pathKey(row.audiotrack, platform))) continue;
    transaction.remove.push(row);
  }
  for (const [id, row] of incoming) {
    const belongs = matchesEditorSelection(row, selection, platform);
    if (existing.has(id)) {
      if (!belongs && selection && !pending.has(id)) transaction.remove.push(existing.get(id));
      else {
        transaction.update.push({ ...row, ...pending.get(id) });
        if (!belongs && selection) deferred.rows.push(row);
      }
    } else if (belongs) transaction.add.push(row);
  }
  return { transaction, deferred };
}
