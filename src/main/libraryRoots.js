import path from 'node:path';

// Roots are explicit catalog membership, independent of whether a drive is online.
export function rootMembership(column, roots, platform = process.platform) {
  const windows = platform === 'win32';
  const flavor = windows ? path.win32 : path.posix;
  const normalizedColumn = windows ? `replace(${column}, char(92), '/')` : column;
  const collation = windows ? 'NOCASE' : 'BINARY';
  const params = [];
  const ranges = roots.map((root) => {
    let directory = flavor.resolve(root);
    if (windows) directory = directory.replaceAll('\\', '/');
    directory = directory.replace(/\/+$/, '');
    params.push(directory, directory + '/', directory + '0');
    return `(${normalizedColumn} COLLATE ${collation} = ? OR
      (${normalizedColumn} COLLATE ${collation} >= ? AND ${normalizedColumn} COLLATE ${collation} < ?))`;
  });
  return { sql: ranges.join(' OR ') || '0', params };
}

export function replaceLibraryRoots(db, roots) {
  return db.transaction(() => {
    const results = [];
    const placeholders = roots.map(() => '?').join(',');
    const removed = db.prepare(roots.length
      ? `DELETE FROM roots WHERE root NOT IN (${placeholders})`
      : 'DELETE FROM roots').run(...roots);
    results.push({ Deleted: removed.changes });
    if (roots.length) {
      const inserted = db.prepare(`INSERT OR IGNORE INTO roots(root) VALUES ${roots.map(() => '(?)').join(',')}`)
        .run(...roots);
      results.push({ Inserted: inserted.changes });
    }
    // Includes leftovers from roots removed by older versions. Match actual paths,
    // not the stored root field, which could have been lost during metadata refresh.
    for (const [table, column] of [
      ['"audio-tracks"', 'audiotrack'], ['albums', 'fullpath'], ['tag_save_jobs', 'file_path']
    ]) {
      const membership = rootMembership(column, roots);
      db.prepare(`DELETE FROM ${table} WHERE NOT (${membership.sql})`).run(...membership.params);
    }
    return results;
  }).immediate();
}
